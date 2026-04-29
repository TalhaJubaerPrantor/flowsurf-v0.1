// VOICE_FEATURE_DISABLED: Audio transcription endpoint temporarily disabled
import { NextResponse } from 'next/server'

export async function POST() {
  return NextResponse.json(
    { error: 'Voice transcription feature is temporarily disabled' },
    { status: 503 }
  )
}

/*
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const audioFile = formData.get('file') as File
    const language = formData.get('language') as string || 'en'

    if (!audioFile) {
      return NextResponse.json(
        { error: 'Audio file is required' },
        { status: 400 }
      )
    }

    // Create a new FormData for the Groq API
    const groqFormData = new FormData()
    groqFormData.append('file', audioFile)
    groqFormData.append('model', 'whisper-large-v3')
    groqFormData.append('language', language)
    groqFormData.append('response_format', 'json')

    // Call Groq API for transcription
    const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.NEXT_PUBLIC_GROQ_API_KEY}`
      },
      body: groqFormData
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('Groq API error:', response.status, response.statusText, errorText)
      // Don't expose external API error details to clients
      return NextResponse.json(
        { error: 'Transcription failed' },
        { status: response.status }
      )
    }

    const data = await response.json()
    return NextResponse.json(data)

  } catch (error) {
    console.error('Transcription error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
*/