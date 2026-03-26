import { DecryptDrop } from '@/components/decrypt-drop'

export default async function DropPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <div>
      <DecryptDrop dropId={id} />
    </div>
  )
}
