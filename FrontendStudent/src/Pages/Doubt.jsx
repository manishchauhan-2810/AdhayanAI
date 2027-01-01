import { useParams } from "react-router-dom";
import DoubtChat from "../components/DoubtChat";
import { currentUser } from "../client";

export default function Doubt() {
  const { id } = useParams();
  return <div className="h-[75vh] rounded-xl border border-gray-200 overflow-hidden">
    <DoubtChat key={id} classId={id} user={currentUser()} />
  </div>;
}
