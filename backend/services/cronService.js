const cron = require("node-cron");
const { dynamoDB } = require("../config/aws");
const sendEmail = require("./emailService");

// Runs every day at 9:00 AM
cron.schedule("0 9 * * *", async () => {
  console.log("[CRON] Running expiry check:", new Date().toISOString());

  try {
    const data = await dynamoDB
      .scan({ TableName: process.env.DYNAMO_TABLE })
      .promise();

    const now = new Date();

    for (const doc of data.Items) {
      const expDate = new Date(doc.expiryDate);
      const diffDays = (expDate - now) / (1000 * 60 * 60 * 24);

      // Already expired
      if (diffDays < 0 && diffDays > -1) {
        await sendEmail(
          doc.userId,
          `⚠️ Document Expired: ${doc.type}`,
          `Your document "${doc.type}" has expired as of ${expDate.toLocaleDateString()}.\n\nPlease renew it as soon as possible.`
        );
      }

      // Expiring in exactly 30 days
      if (diffDays >= 29 && diffDays < 30) {
        await sendEmail(
          doc.userId,
          `⏰ Document Expiring in 30 Days: ${doc.type}`,
          `Your document "${doc.type}" will expire on ${expDate.toLocaleDateString()} (30 days from now).\n\nPlease take action before it expires.`
        );
      }

      // Expiring in exactly 7 days
      if (diffDays >= 6 && diffDays < 7) {
        await sendEmail(
          doc.userId,
          `🚨 Document Expiring in 7 Days: ${doc.type}`,
          `URGENT: Your document "${doc.type}" will expire on ${expDate.toLocaleDateString()} (7 days from now).\n\nPlease renew it immediately.`
        );
      }

      // Expiring in exactly 1 day
      if (diffDays >= 0 && diffDays < 1) {
        await sendEmail(
          doc.userId,
          `🔴 Document Expiring TOMORROW: ${doc.type}`,
          `CRITICAL: Your document "${doc.type}" expires TOMORROW on ${expDate.toLocaleDateString()}.\n\nPlease take immediate action.`
        );
      }
    }

    console.log("[CRON] Expiry check complete.");
  } catch (err) {
    console.error("[CRON] Error:", err.message);
  }
});

console.log("[CRON] Scheduler started - checks daily at 9:00 AM");