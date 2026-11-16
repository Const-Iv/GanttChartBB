"use client";

import TimeImportConnectDialog, { type TimeImportConnectDialogProps } from "./TimeImportConnectDialog";
import type { TimeDoctorConnectionStatus } from "@/lib/timeDoctorConnection";

export {
  filterTimeDoctorProjects,
  formatTimeDoctorDateKey,
  parseTimeDoctorDateKey,
  TIME_DOCTOR_PROJECT_SEARCH_LIMIT,
} from "./TimeImportConnectDialog";

type Props = Omit<TimeImportConnectDialogProps, "source" | "nativeConnection" | "connectionStatus" | "onDisconnect"> & {
  connectionStatus: TimeDoctorConnectionStatus;
  onDisconnect: () => Promise<void>;
};

export default function TimeDoctorConnectDialog(props: Props) {
  return <TimeImportConnectDialog {...props} />;
}
