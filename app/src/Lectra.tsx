import "@/assets/css/main.css";
import { Database } from "./models/DB/Database";
import { RecordingPage } from "./pages/RecordingPage";

interface LectraProps {
  database: Database;
}

const Lectra = ({database}: LectraProps) => {
  return <RecordingPage></RecordingPage>;
};

export default Lectra;
