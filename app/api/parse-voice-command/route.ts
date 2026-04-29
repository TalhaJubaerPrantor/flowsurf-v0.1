// VOICE_FEATURE_DISABLED: Voice command parsing endpoint temporarily disabled
import { NextResponse } from 'next/server'

// VOICE_FEATURE_DISABLED: Voice command parsing functionality temporarily disabled
export async function POST() {
  return NextResponse.json(
    { error: 'Voice command feature is temporarily disabled' },
    { status: 503 }
  )
}

/*
interface VoiceCommandRequest {
  command: string
}

interface VoiceCommandResponse {
  action: 'connect' | 'create' | 'delete' | 'zoom' | 'rename' | 'move' | 'unknown'
  fromType: string | null
  fromIndex: number | null
  toType: string | null
  toIndex: number | null
  extras?: Record<string, any>
}
*/

/*
const VOICE_COMMAND_PROMPT = `You are a voice command interpreter for a visual canvas application (like React Flow).
Your job is to convert any natural language voice command into strict JSON output representing an action.
The user may speak casually, vaguely, or inconsistently — but you always resolve intent.

Rules:
- Always output valid JSON. No explanation, no prose.
- Extract meaning even if words differ: connect/link/join/hook → "connect", create/add/spawn/drop → "create", delete/remove/get rid of/trash → "delete", zoom in/zoom out/fit view → "zoom"
- If spoken numbers (one, first, second, too) appear, convert them to integers.
- Identify node type names (e.g., "pdf", "chat", "note", "text", "screenshot", "canvas").
- If the command is unclear, respond with: { "action": "unknown" }

Use this exact JSON schema:
{
  "action": "connect | create | delete | zoom | rename | move | unknown",
  "fromType": "string | null",
  "fromIndex": "number | null",
  "toType": "string | null",
  "toIndex": "number | null",
  "extras": {}
}

Examples:
Input: "link pdf one and chat two"
Output: { "action": "connect", "fromType": "pdf", "fromIndex": 1, "toType": "chat", "toIndex": 2, "extras": {} }

Input: "please delete chat node 3"
Output: { "action": "delete", "fromType": "chat", "fromIndex": 3, "toType": null, "toIndex": null, "extras": {} }

Input: "create a pdf node"
Output: { "action": "create", "fromType": "pdf", "fromIndex": null, "toType": null, "toIndex": null, "extras": {} }

Input: "zoom everything out"
Output: { "action": "zoom", "fromType": null, "fromIndex": null, "toType": null, "toIndex": null, "extras": { "mode": "fit" } }

Input: "rename pdf 2 to report"
Output: { "action": "rename", "fromType": "pdf", "fromIndex": 2, "toType": null, "toIndex": null, "extras": { "newName": "report" } }

Final instruction: Interpret the user's sentence and output JSON only — never text, never explanation. If values don't exist, assign null.`

function parseNumberWords(text: string): number | null {
  const numberWords: Record<string, number> = {
    'one': 1, 'first': 1, 'once': 1,
    'two': 2, 'second': 2, 'twice': 2, 'to': 2,
    'three': 3, 'third': 3,
    'four': 4, 'fourth': 4,
    'five': 5, 'fifth': 5,
    'six': 6, 'sixth': 6,
    'seven': 7, 'seventh': 7,
    'eight': 8, 'eighth': 8,
    'nine': 9, 'ninth': 9,
    'ten': 10, 'tenth': 10
  }

  const lowerText = text.toLowerCase().trim()
  return numberWords[lowerText] || null
}

export async function POST(request: NextRequest) {
  try {
    const { command }: VoiceCommandRequest = await request.json()

    if (!command || typeof command !== 'string') {
      return NextResponse.json(
        { error: 'Command is required and must be a string' },
        { status: 400 }
      )
    }

    // Try to parse locally first for simple commands
    const localResult = parseSimpleCommand(command)
    if (localResult) {
      return NextResponse.json(localResult)
    }

    // For complex commands, use Groq API
    const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.NEXT_PUBLIC_GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        messages: [
          {
            role: 'system',
            content: VOICE_COMMAND_PROMPT
          },
          {
            role: 'user',
            content: command
          }
        ],
        temperature: 0.1,
        max_tokens: 200,
      }),
    })

    if (!groqResponse.ok) {
      const errorText = await groqResponse.text()
      console.error('Groq API error:', groqResponse.status, groqResponse.statusText, errorText)
      // Fall back to local parsing or return unknown
      return NextResponse.json({ action: 'unknown' })
    }

    const groqData = await groqResponse.json()
    const content = groqData.choices?.[0]?.message?.content?.trim()

    if (!content) {
      return NextResponse.json({ action: 'unknown' })
    }

    try {
      const parsedResponse = JSON.parse(content)
      return NextResponse.json(parsedResponse)
    } catch (parseError) {
      console.error('Failed to parse AI response:', content, parseError)
      return NextResponse.json({ action: 'unknown' })
    }

  } catch (error) {
    console.error('Voice command parsing error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

function parseSimpleCommand(command: string): VoiceCommandResponse | null {
  const lowerCommand = command.toLowerCase()

  // Create commands: "create file", "add chat", "new note"
  if (lowerCommand.includes('create') || lowerCommand.includes('add') || lowerCommand.includes('new')) {
    const nodeTypes = ['file', 'chat', 'note', 'text', 'screenshot', 'page']
    for (const nodeType of nodeTypes) {
      if (lowerCommand.includes(nodeType)) {
        return {
          action: 'create',
          fromType: nodeType,
          fromIndex: null,
          toType: null,
          toIndex: null,
          extras: {}
        }
      }
    }
  }

  // Delete commands: "delete chat 3", "remove file 1"
  if (lowerCommand.includes('delete') || lowerCommand.includes('remove') || lowerCommand.includes('get rid of')) {
    const nodeTypes = ['file', 'chat', 'note', 'text', 'screenshot', 'page']
    const words = lowerCommand.split(/\s+/)

    for (const nodeType of nodeTypes) {
      if (lowerCommand.includes(nodeType)) {
        let index: number | null = null

        for (let i = 0; i < words.length; i++) {
          const parsedIndex = parseNumberWords(words[i]) || parseInt(words[i])
          if (parsedIndex && !isNaN(parsedIndex) && parsedIndex > 0) {
            index = parsedIndex
            break
          }
        }

        if (index) {
          return {
            action: 'delete',
            fromType: nodeType,
            fromIndex: index,
            toType: null,
            toIndex: null,
            extras: {}
          }
        }
      }
    }
  }

  // Connect commands: "connect chat 1 and file 2", "link note 3 to text 1"
  if (lowerCommand.includes('connect') || lowerCommand.includes('link') || lowerCommand.includes('hook up')) {
    const nodeTypes = ['file', 'chat', 'note', 'text', 'screenshot', 'page']
    const words = lowerCommand.split(/\s+/)

    let fromType = null, toType = null, fromIndex = null, toIndex = null
    let currentType = null

    for (const nodeType of nodeTypes) {
      if (lowerCommand.includes(nodeType)) {
        if (!fromType) {
          fromType = nodeType
          currentType = nodeType
        } else if (!toType && nodeType !== currentType) {
          toType = nodeType
          break
        }
      }
    }

    if (fromType && toType) {
      const numbers: number[] = []
      for (let i = 0; i < words.length; i++) {
        const parsedIndex = parseNumberWords(words[i]) || parseInt(words[i])
        if (parsedIndex && !isNaN(parsedIndex) && parsedIndex > 0) {
          numbers.push(parsedIndex)
        }
      }

      if (numbers.length >= 2) {
        return {
          action: 'connect',
          fromType,
          fromIndex: numbers[0],
          toType,
          toIndex: numbers[1],
          extras: {}
        }
      }
    }
  }

  // Rename commands: "rename chat 3 to meeting", "change file 1 name to report"
  if (lowerCommand.includes('rename') || lowerCommand.includes('change')) {
    const nodeTypes = ['file', 'chat', 'note', 'text', 'screenshot', 'page']
    const words = lowerCommand.split(/\s+/)

    for (const nodeType of nodeTypes) {
      if (lowerCommand.includes(nodeType)) {
        let index: number | null = null

        for (let i = 0; i < words.length; i++) {
          const parsedIndex = parseNumberWords(words[i]) || parseInt(words[i])
          if (parsedIndex && !isNaN(parsedIndex) && parsedIndex > 0) {
            index = parsedIndex
            break
          }
        }

        const toIndex = words.indexOf('to')
        if (index && toIndex !== -1 && toIndex < words.length - 1) {
          const newName = words.slice(toIndex + 1).join(' ')
          return {
            action: 'rename',
            fromType: nodeType,
            fromIndex: index,
            toType: null,
            toIndex: null,
            extras: { newName }
          }
        }
      }
    }
  }

  // Zoom commands: "zoom everything out", "fit view"
  if (lowerCommand.includes('zoom')) {
    if (lowerCommand.includes('fit') || lowerCommand.includes('everything')) {
      return {
        action: 'zoom',
        fromType: null,
        fromIndex: null,
        toType: null,
        toIndex: null,
        extras: { mode: 'fit' }
      }
    }
  }

  return null
}
*/