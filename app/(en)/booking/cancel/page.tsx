import CancelBookingPage, { type CancellationPageProps } from "../../../CancelBookingPage";
import { messages } from "@/messages";

export const dynamic = "force-dynamic";
export const metadata = { title: messages.en.cancellation.metadataTitle, robots: { index: false, follow: false } };

export default function EnglishCancellation(props: CancellationPageProps) {
  return <CancelBookingPage {...props} locale="en" />;
}
