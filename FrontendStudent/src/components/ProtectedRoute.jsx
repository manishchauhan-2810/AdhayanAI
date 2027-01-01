import { Navigate } from "react-router-dom";
import { currentUser } from "../client";
export default function ProtectedRoute({ children, requiredRole }) {
  return currentUser()?.role === requiredRole ? children : <Navigate to="/login" replace />;
}
