import { RecentRecordingBundle } from "@/components/shared/RecentRecordingBundle";
import { Recording } from "@/models/Recording";
import { useMemo } from "react";
import { ScrollView, View } from "react-native";

interface RecentsSectionProps {
  recordings: Recording[];
}

interface RecordingGroup {
  title: string;
  recordings: Recording[];
}

const getDayOrdinal = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) /
  (24 * 60 * 60 * 1000);

function groupRecordings(recordings: Recording[]): RecordingGroup[] {
  const now = new Date();
  const todayOrdinal = getDayOrdinal(now);
  const currentWeekStart = todayOrdinal - ((now.getDay() + 6) % 7);
  const previousWeekStart = currentWeekStart - 7;
  const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
  });
  const monthFormatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
  });
  const groups = new Map<string, Recording[]>();

  const getTitle = (created: Date) => {
    if (Number.isNaN(created.getTime())) {
      throw new Error("Cannot group a recording with an invalid creation date");
    }

    const recordingOrdinal = getDayOrdinal(created);
    const daysAgo = todayOrdinal - recordingOrdinal;

    if (daysAgo === 0) return "Today";
    if (daysAgo === 1) return "Yesterday";
    if (daysAgo >= 2 && daysAgo <= 6) {
      return weekdayFormatter.format(created);
    }
    if (
      recordingOrdinal >= previousWeekStart &&
      recordingOrdinal < currentWeekStart
    ) {
      return "Last week";
    }

    if (
      created.getFullYear() === now.getFullYear() &&
      created.getMonth() === now.getMonth()
    ) {
      return "This month";
    }

    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    if (
      created.getFullYear() === lastMonth.getFullYear() &&
      created.getMonth() === lastMonth.getMonth()
    ) {
      return "Last month";
    }

    return `${monthFormatter.format(created)} ${created.getFullYear()}`;
  };

  const sortedRecordings = [...recordings].sort(
    (first, second) => second.created.getTime() - first.created.getTime(),
  );

  for (const recording of sortedRecordings) {
    const title = getTitle(recording.created);
    const group = groups.get(title);
    if (group) {
      group.push(recording);
    } else {
      groups.set(title, [recording]);
    }
  }

  return Array.from(groups, ([title, groupedRecordings]) => ({
    title,
    recordings: groupedRecordings,
  }));
}

export const RecentRecordingsPage = ({recordings}: RecentsSectionProps) => {
  const groupedRecordings = useMemo(
    () => groupRecordings(recordings),
    [recordings],
  );
  return (
    <ScrollView
      className="flex-1"
      nestedScrollEnabled
      contentContainerStyle={{padding: 16, paddingTop: 64, paddingBottom: 96}}
    >
      <View className="gap-5">
        {groupedRecordings.map((group) => (
          <RecentRecordingBundle
            key={group.title}
            title={group.title}
            recordings={group.recordings}
          />
        ))}
      </View>
    </ScrollView>
  );
};
