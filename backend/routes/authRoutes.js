const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const { dynamoDB } = require("../config/aws");

// REGISTER
router.post("/register", async (req, res) => {
  const { email, password } = req.body;

  const hashed = await bcrypt.hash(password, 10);

  await dynamoDB.put({
    TableName: "Users",
    Item: {
      email,
      password: hashed,
    },
  }).promise();

  res.json({ message: "Registered successfully" });
});

// LOGIN
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  const data = await dynamoDB.get({
    TableName: "Users",
    Key: { email },
  }).promise();

  if (!data.Item) return res.status(400).json({ error: "User not found" });

  const valid = await bcrypt.compare(password, data.Item.password);

  if (!valid) return res.status(400).json({ error: "Wrong password" });

  res.json({ email });
});

module.exports = router;