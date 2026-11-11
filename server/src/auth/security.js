const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User } = require("../models");

const DEFAULT_JWT_SECRET = "change-this-secret-key-in-production";
const JWT_SECRET = process.env.JWT_SECRET || DEFAULT_JWT_SECRET;
if (process.env.NODE_ENV === "production" && JWT_SECRET === DEFAULT_JWT_SECRET) {
  throw new Error("JWT_SECRET must be set to a strong random value in production");
}
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1d";
const BCRYPT_SALT_ROUNDS = 12;

async function verifyPassword(plainPassword, hashedPassword) {
  return bcrypt.compare(plainPassword, hashedPassword);
}

async function getPasswordHash(password) {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}

/**
 * Signs a JWT. Expiry comes from JWT_EXPIRES_IN (default 1 day).
 */
function createAccessToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

/**
 * Looks up a user by email and verifies the password. Returns null for both
 * an unknown email and a wrong password, so callers can't distinguish them
 * (prevents user enumeration).
 */
async function authenticateUser(email, password) {
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) return null;
  const valid = await verifyPassword(password, user.hashedPassword);
  if (!valid) return null;
  return user;
}

module.exports = {
  verifyPassword,
  getPasswordHash,
  createAccessToken,
  authenticateUser,
  JWT_SECRET,
};
