const { dynamoDB } = require("../config/aws");
const bcrypt = require("bcryptjs");

// ── REGISTER ──────────────────────────────────────────────────────────────────
const registerUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password)
      return res.status(400).json({ error: "Email and password required." });

    // Check if already exists
    const existing = await dynamoDB.get({
      TableName: "Users",
      Key: { email },
    }).promise();

    if (existing.Item)
      return res.status(400).json({ error: "Email already registered." });

    const hashed = await bcrypt.hash(password, 10);

    await dynamoDB.put({
      TableName: "Users",
      Item: {
        email,
        password: hashed,
        createdAt: new Date().toISOString(),
      },
    }).promise();

    res.json({ message: "Registered successfully." });

  } catch (err) {
    console.error("Register error:", err);
    res.status(500).json({ error: "Registration failed." });
  }
};

// ── LOGIN ─────────────────────────────────────────────────────────────────────
const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password)
      return res.status(400).json({ error: "Email and password required." });

    const data = await dynamoDB.get({
      TableName: "Users",
      Key: { email },
    }).promise();

    if (!data.Item)
      return res.status(400).json({ error: "No account found with this email." });

    const valid = await bcrypt.compare(password, data.Item.password);

    if (!valid)
      return res.status(400).json({ error: "Incorrect password." });

    // NO JWT
    res.json({
      userId: email,
      email,
    });

  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Login failed." });
  }
};

module.exports = { registerUser, loginUser };