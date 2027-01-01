import jwt from "jsonwebtoken";
import User from "../models/User.js";

export async function authenticatedUser(token) {
  if (typeof token !== "string" || !token) throw new Error("Missing token");
  const { id } = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  const user = await User.findById(id).select("-password");
  if (!user) throw new Error("Invalid session");
  return user;
}

export async function authMiddleware(req, res, next) {
  try {
    req.user = await authenticatedUser(req.header("Authorization")?.match(/^Bearer (.+)$/i)?.[1]);
    next();
  } catch {
    res.status(401).json({ error: "Sign in again to continue." });
  }
}

export const authorizeRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: "Unauthorized role." });
  next();
};
