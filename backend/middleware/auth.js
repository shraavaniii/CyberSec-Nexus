import jwt from "jsonwebtoken"

export function requireLogin(req, res, next) {
  const token = req.headers.authorization?.split(" ")[1]
  if (!token) return res.status(401).json({ message: "Login required" })
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET)
    next()
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" })
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ message: "Admins only" })
  }
  next()
}
export function requireOwner(req, res, next) {
  if (req.user.username !== req.params.username && req.user.role !== "admin") {
    return res.status(403).json({ message: "Not your reports" })
  }
  next()
}
