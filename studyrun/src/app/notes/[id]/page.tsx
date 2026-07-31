import { FlashcardBrowser } from "@/components/notes/FlashcardBrowser";

export default async function NoteSetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <FlashcardBrowser noteSetId={id} />;
}
