import { redirect } from "next/navigation";

/** Travel Mode was merged into the Today card. Old links and home-screen shortcuts land there. */
export default async function TravelMode({ params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  redirect(`/t/${tripId}`);
}
