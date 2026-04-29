'use server'

import { Client } from '@notionhq/client'

import { createClient } from '@/lib/supabase/server'

// Initialize Notion client with user's token
const getNotionClient = async () => {
  // 1. Try to get token from DB
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (user) {
    const { data: integration } = await supabase
      .from('user_integrations')
      .select('access_token')
      .eq('user_id', user.id)
      .eq('provider', 'notion')
      .single()
      
    if (integration?.access_token) {
      return new Client({ auth: integration.access_token })
    }
  }

  // 2. Fallback to env var (for legacy/single-user mode)
  const apiKey = process.env.NOTION_API_KEY
  if (apiKey) {
    return new Client({ auth: apiKey })
  }

  throw new Error('No Notion integration found. Please connect Notion.')
}

export type NotionPage = {
  id: string
  title: string
  url: string
  lastEditedTime: string
}

export async function listNotionPages(): Promise<{ success: boolean; pages?: NotionPage[]; error?: string }> {
  try {
    const notion = await getNotionClient()
    
    // Search for pages
    const response = await notion.search({
      filter: {
        value: 'page',
        property: 'object'
      },
      sort: {
        direction: 'descending',
        timestamp: 'last_edited_time'
      },
      page_size: 50
    })

    const pages: NotionPage[] = response.results.map((page: any) => {
      // Extract title safely
      let title = 'Untitled'
      if (page.properties) {
        // Handle different title property types (usually 'title' or 'Name')
        const titleProp = Object.values(page.properties).find((prop: any) => prop.type === 'title') as any
        if (titleProp && titleProp.title && titleProp.title.length > 0) {
          title = titleProp.title.map((t: any) => t.plain_text).join('')
        }
      }

      return {
        id: page.id,
        title,
        url: page.url,
        lastEditedTime: page.last_edited_time
      }
    })

    return { success: true, pages }
  } catch (error) {
    console.error('Error listing Notion pages:', error)
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to fetch Notion pages' 
    }
  }
}

export async function getNotionPageContent(pageId: string): Promise<{ success: boolean; content?: string; error?: string }> {
  try {
    const notion = await getNotionClient()
    
    // Recursive function to fetch blocks and their children
    const fetchBlocksRecursively = async (blockId: string): Promise<any[]> => {
      const blocks = []
      let cursor
      
      while (true) {
        const { results, next_cursor } = await notion.blocks.children.list({
          block_id: blockId,
          start_cursor: cursor,
        })
        
        blocks.push(...results)
        
        if (!next_cursor) break
        cursor = next_cursor
      }

      // Fetch children for blocks that have them
      // Use Promise.all to fetch in parallel, but limit concurrency if needed
      await Promise.all(blocks.map(async (block: any) => {
        if (block.has_children) {
          // Prevent infinite recursion or too deep nesting if necessary
          // For now, we'll just fetch one level deep for common containers
          // or fully recursive. Let's go fully recursive but be mindful of depth.
          // Notion API rate limits might be an issue for huge pages.
          block.children = await fetchBlocksRecursively(block.id)
        }
      }))

      return blocks
    }

    const blocks = await fetchBlocksRecursively(pageId)
    const htmlContent = convertBlocksToHtml(blocks)
    
    return { success: true, content: htmlContent }
  } catch (error) {
    console.error('Error fetching Notion page content:', error)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error fetching page content'
    console.error('Full error details:', JSON.stringify(error, null, 2))
    return { success: false, error: errorMessage }
  }
}

// Simple block to HTML converter
function convertBlocksToHtml(blocks: any[]): string {
  let html = ''

  for (const block of blocks) {
    try {
      if (!block.type) continue

      const childrenHtml = block.children ? convertBlocksToHtml(block.children) : ''

      switch (block.type) {
        case 'paragraph':
          html += createTag('p', block.paragraph.rich_text)
          break
        case 'heading_1':
          html += createTag('h1', block.heading_1.rich_text)
          break
        case 'heading_2':
          html += createTag('h2', block.heading_2.rich_text)
          break
        case 'heading_3':
          html += createTag('h3', block.heading_3.rich_text)
          break
        case 'bulleted_list_item':
          html += `<ul><li>${extractText(block.bulleted_list_item.rich_text)}${childrenHtml}</li></ul>`
          break
        case 'numbered_list_item':
          html += `<ol><li>${extractText(block.numbered_list_item.rich_text)}${childrenHtml}</li></ol>`
          break
        case 'to_do':
          const checked = block.to_do.checked ? 'checked' : ''
          html += `<div class="todo-item"><input type="checkbox" ${checked} disabled> ${extractText(block.to_do.rich_text)}${childrenHtml}</div>`
          break
        case 'toggle':
          html += `<details><summary>${extractText(block.toggle.rich_text)}</summary>${childrenHtml}</details>`
          break
        case 'quote':
          html += `<blockquote>${extractText(block.quote.rich_text)}${childrenHtml}</blockquote>`
          break
        case 'code':
          html += `<pre><code>${extractText(block.code.rich_text)}</code></pre>`
          break
        case 'divider':
          html += '<hr />'
          break
        case 'child_page':
          html += `<p><strong><a href="${block.child_page.title}" target="_blank">📄 ${block.child_page.title}</a></strong></p>`
          break
        case 'image':
           const src = block.image.type === 'external' ? block.image.external.url : block.image.file.url
           const caption = extractText(block.image.caption)
           html += `<figure><img src="${src}" alt="${caption}" /><figcaption>${caption}</figcaption></figure>`
           break
        default:
          // Ignore unsupported blocks
          break
      }
    } catch (err) {
      console.warn(`Failed to convert block type ${block.type}:`, err)
      // Continue to next block instead of failing entire page
    }
  }

  return html
}

function createTag(tag: string, richText: any[]): string {
  const text = extractText(richText)
  return text ? `<${tag}>${text}</${tag}>` : ''
}

function extractText(richText: any[]): string {
  if (!richText || richText.length === 0) return ''
  
  return richText.map((t: any) => {
    let text = t.plain_text
    
    // Apply basic formatting
    if (t.annotations) {
      if (t.annotations.bold) text = `<strong>${text}</strong>`
      if (t.annotations.italic) text = `<em>${text}</em>`
      if (t.annotations.strikethrough) text = `<del>${text}</del>`
      if (t.annotations.underline) text = `<u>${text}</u>`
      if (t.annotations.code) text = `<code>${text}</code>`
    }
    
    if (t.href) {
      text = `<a href="${t.href}" target="_blank">${text}</a>`
    }
    
    return text
  }).join('')
}
