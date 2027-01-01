import { Navigate } from "react-router-dom";
import { currentUser } from "../client";
export default function PublicRoute({ children, currentRole }) {
  return currentUser()?.role === currentRole ? <Navigate to="/" replace /> : children;
}
