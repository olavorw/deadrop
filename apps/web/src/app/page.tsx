import { CreateDrop } from '@/components/create-drop'
import { TypingTagline } from '@/components/typing-tagline'

export default function Home() {
  return (
    <div>
      <div className="mb-10 text-center">
        <h1 className="mb-3 text-2xl font-bold tracking-tight text-text">
          encrypted dead drops
        </h1>
        <TypingTagline />
      </div>
      <CreateDrop />
    </div>
  )
}
