const { s3, dynamoDB } = require("../config/aws");
const multer = require("multer");
const sendEmail = require("../services/emailService");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/msword",
      "image/jpeg",
      "image/png",
      "image/jpg",
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("File type not allowed. Use PDF, DOCX, DOC, JPG, PNG"));
    }
  },
}).single("file");

// ─── UPLOAD ───────────────────────────────────────────────────────────────────
const uploadDocument = (req, res) => {
  upload(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });

    try {
      const { userId, type, expiryDate } = req.body;
      const file = req.file;

      if (!file)       return res.status(400).json({ error: "No file provided" });
      if (!userId)     return res.status(400).json({ error: "userId is required" });
      if (!type)       return res.status(400).json({ error: "type is required" });
      if (!expiryDate) return res.status(400).json({ error: "expiryDate is required" });

      // s3Key uses userId prefix so it's always findable
      const safeFilename = file.originalname.replace(/\s+/g, "_");
      const s3Key = `${userId}/${Date.now()}_${safeFilename}`;

      await s3.upload({
        Bucket: process.env.S3_BUCKET_NAME,
        Key: s3Key,
        Body: file.buffer,
        ContentType: file.mimetype,
        // Private by default — we use signed URLs
      }).promise();

      const documentId = s3Key; // documentId == s3Key for new uploads

      await dynamoDB.put({
        TableName: process.env.DYNAMO_TABLE,
        Item: {
          userId,
          documentId,
          s3Key,                        // always store s3Key explicitly
          type,
          expiryDate,
          uploadedAt: new Date().toISOString(),
        },
      }).promise();

      // Confirmation email
      try {
        await sendEmail(
          userId,
          "Document Uploaded Successfully",
          `Hi,\n\nYour document "${type}" has been uploaded successfully.\n\nExpiry Date: ${new Date(expiryDate).toLocaleString()}\n\nYou will receive reminders 30 days, 7 days, and 1 day before expiry.\n\n— Smart Doc System`
        );
      } catch (e) {
        console.log("Upload email failed (non-critical):", e.message);
      }

      res.json({ message: "Uploaded successfully", documentId });
    } catch (error) {
      console.error("Upload error:", error);
      res.status(500).json({ error: "Upload failed: " + error.message });
    }
  });
};

// ─── GET DOCUMENTS ────────────────────────────────────────────────────────────
const getDocuments = async (req, res) => {
  try {
    const { userId } = req.query;

    const params = { TableName: process.env.DYNAMO_TABLE };
    if (userId) {
      params.FilterExpression = "userId = :uid";
      params.ExpressionAttributeValues = { ":uid": userId };
    }

    const data = await dynamoDB.scan(params).promise();
    const now = new Date();

    // Deduplicate
    const seen = new Set();
    const items = data.Items.filter((item) => {
      if (seen.has(item.documentId)) return false;
      seen.add(item.documentId);
      return true;
    });

    const expired = [], expiringSoon = [], safe = [];

    items.forEach((doc) => {
      const diff = (new Date(doc.expiryDate) - now) / (1000 * 60 * 60 * 24);
      if (diff < 0)       expired.push(doc);
      else if (diff <= 30) expiringSoon.push(doc);
      else                 safe.push(doc);
    });

    res.json({ expired, expiringSoon, safe });
  } catch (error) {
    console.error("Get documents error:", error);
    res.status(500).json({ error: "Failed to fetch: " + error.message });
  }
};

// ─── GET SIGNED VIEW URL ──────────────────────────────────────────────────────
const getViewUrl = async (req, res) => {
  try {
    const { documentId } = req.params;
    const { userId } = req.query;

    if (!userId) return res.status(400).json({ error: "userId is required" });

    const decodedId = decodeURIComponent(documentId);

    // Fetch from DynamoDB to verify ownership
    const data = await dynamoDB.get({
      TableName: process.env.DYNAMO_TABLE,
      Key: { userId, documentId: decodedId },
    }).promise();

    if (!data.Item) {
      return res.status(404).json({ error: "Document not found" });
    }

    // Resolve the correct S3 key:
    // New uploads: s3Key field exists
    // Old uploads: documentId IS the s3 key (e.g. "1777481287243_22.pdf")
    const s3Key = data.Item.s3Key || data.Item.documentId;

    const signedUrl = await s3.getSignedUrlPromise("getObject", {
      Bucket: process.env.S3_BUCKET_NAME,
      Key: s3Key,
      Expires: 900, // 15 min
    });

    res.json({ url: signedUrl });
  } catch (error) {
    console.error("View URL error:", error);
    res.status(500).json({ error: "Failed to generate URL: " + error.message });
  }
};

// ─── DELETE ───────────────────────────────────────────────────────────────────
const deleteDocument = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.body;

    if (!userId) return res.status(400).json({ error: "userId is required" });

    const decodedId = decodeURIComponent(id);

    const data = await dynamoDB.get({
      TableName: process.env.DYNAMO_TABLE,
      Key: { userId, documentId: decodedId },
    }).promise();

    if (!data.Item) return res.status(404).json({ error: "Document not found" });

    const s3Key = data.Item.s3Key || data.Item.documentId;

    // Delete from S3
    await s3.deleteObject({
      Bucket: process.env.S3_BUCKET_NAME,
      Key: s3Key,
    }).promise();

    // Delete from DynamoDB
    await dynamoDB.delete({
      TableName: process.env.DYNAMO_TABLE,
      Key: { userId, documentId: decodedId },
    }).promise();

    res.json({ message: "Deleted successfully" });
  } catch (error) {
    console.error("Delete error:", error);
    res.status(500).json({ error: "Delete failed: " + error.message });
  }
};

// ─── UPDATE ───────────────────────────────────────────────────────────────────
const updateDocument = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId, expiryDate, type } = req.body;

    if (!userId) return res.status(400).json({ error: "userId is required" });

    const decodedId = decodeURIComponent(id);

    let UpdateExpression = "set expiryDate = :e";
    const ExpressionAttributeValues = { ":e": expiryDate };
    const ExpressionAttributeNames = {};

    if (type) {
      UpdateExpression += ", #t = :t";
      ExpressionAttributeValues[":t"] = type;
      ExpressionAttributeNames["#t"] = "type"; // reserved word in DynamoDB
    }

    const params = {
      TableName: process.env.DYNAMO_TABLE,
      Key: { userId, documentId: decodedId },
      UpdateExpression,
      ExpressionAttributeValues,
      ReturnValues: "ALL_NEW",
    };
    if (type) params.ExpressionAttributeNames = ExpressionAttributeNames;

    await dynamoDB.update(params).promise();

    res.json({ message: "Updated successfully" });
  } catch (error) {
    console.error("Update error:", error);
    res.status(500).json({ error: "Update failed: " + error.message });
  }
};

module.exports = {
  uploadDocument,
  getDocuments,
  getViewUrl,
  deleteDocument,
  updateDocument,
};