const router = require("express").Router();

const {
  uploadDocument,
  getDocuments,
  getViewUrl,
  deleteDocument,
  updateDocument,
} = require("../controllers/documentController");

// NO AUTH / NO JWT

router.post("/upload", uploadDocument);
router.get("/", getDocuments);
router.get("/view/:documentId", getViewUrl);
router.delete("/:id", deleteDocument);
router.put("/:id", updateDocument);

module.exports = router;