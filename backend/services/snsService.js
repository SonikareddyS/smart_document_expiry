const AWS = require("aws-sdk");

AWS.config.update({
  region: process.env.AWS_REGION,
});

const sns = new AWS.SNS();

const sendSNS = async (message) => {
  try {
    await sns
      .publish({
        Message: message,
        Subject: "Document Reminder",
        TopicArn: process.env.SNS_TOPIC_ARN,
      })
      .promise();

    console.log("📲 SNS sent");
  } catch (err) {
    console.log("❌ SNS error:", err.message);
  }
};

module.exports = sendSNS;