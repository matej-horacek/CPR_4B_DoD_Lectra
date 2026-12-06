import { View } from "react-native";

interface ViewSubjectProps {
	subjectId: number;
}

export default function ViewSubject({subjectId}: ViewSubjectProps) {
	return <View className="w-full h-full bg-violet-600"></View>;
}
