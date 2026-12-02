import "@/assets/css/main.css";
import { StyleSheet } from "react-native";
import { Database } from "./models/DB/Database";
import { RecordingPage } from "./pages/RecordingPage";

interface LectraProps {
  database: Database;
}

const Lectra = ({database}: LectraProps) => {
  return <RecordingPage database={database}></RecordingPage>;
};

export default Lectra;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  status: {
    fontSize: 18,
    marginBottom: 20,
  },
  uriText: {
    marginTop: 20,
    fontSize: 18,
    color: "gray",
    textAlign: "center",
    userSelect: "all",
  },
});
