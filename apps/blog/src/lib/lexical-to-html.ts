/**
 * Lexical to HTML converter
 * Converts Lexical editor state JSON to HTML string for rendering
 */

type LexicalNode = {
  type: string
  children?: LexicalNode[]
  text?: string
  format?: number
  url?: string
  tag?: string
  listType?: string
  value?: number
  fields?: {
    link?: string
  }
  [key: string]: unknown
}

type LexicalEditorState = {
  root: {
    type: string
    children: LexicalNode[]
    [key: string]: unknown
  }
}

/**
 * Converts a Lexical editor state or JSON string to HTML
 * @param input - LexicalEditorState object or JSON string
 * @returns HTML string
 */
export function lexicalToHtml(input: LexicalEditorState | string): string {
  let state: LexicalEditorState

  // Parse if input is a string
  if (typeof input === 'string') {
    try {
      state = JSON.parse(input) as LexicalEditorState
    } catch {
      console.error('Failed to parse Lexical JSON')
      return ''
    }
  } else {
    state = input
  }

  if (!state?.root?.children) {
    return ''
  }

  return convertNodes(state.root.children)
}

/**
 * Converts an array of Lexical nodes to HTML
 */
function convertNodes(nodes: LexicalNode[]): string {
  return nodes.map(node => convertNode(node)).join('')
}

/**
 * Converts a single Lexical node to HTML
 */
function convertNode(node: LexicalNode): string {
  const text = node.text || ''

  switch (node.type) {
    case 'root':
      return convertNodes(node.children || [])

    case 'paragraph':
      return `<p>${convertNodes(node.children || [])}</p>`

    case 'heading':
      const tag = node.tag || 'h1'
      return `<${tag}>${convertNodes(node.children || [])}</${tag}>`

    case 'text':
      return applyTextFormat(text, node.format || 0)

    case 'link':
      const href = node.url || node.fields?.link || '#'
      return `<a href="${href}">${convertNodes(node.children || [])}</a>`

    case 'list':
      const listTag = node.listType === 'number' ? 'ol' : 'ul'
      const listItems = (node.children || []).map(child =>
        `<li>${convertNodes(child.children || [])}</li>`
      ).join('')
      return `<${listTag}>${listItems}</${listTag}>`

    case 'listitem':
      // List items are handled in the list case
      return convertNodes(node.children || [])

    case 'quote':
      return `<blockquote>${convertNodes(node.children || [])}</blockquote>`

    case 'code':
      return `<pre><code>${escapeHtml(text)}</code></pre>`

    case 'linebreak':
      return '<br/>'

    default:
      // For unknown types, try to render children or return text
      if (node.children) {
        return convertNodes(node.children)
      }
      return escapeHtml(text)
  }
}

/**
 * Applies text formatting (bold, italic, etc.)
 */
function applyTextFormat(text: string, format: number): string {
  let result = escapeHtml(text)

  // Lexical format flags
  const IS_BOLD = 1
  const IS_ITALIC = 1 << 1
  const IS_UNDERLINE = 1 << 2
  const IS_STRIKETHROUGH = 1 << 3

  if (format & IS_BOLD) {
    result = `<strong>${result}</strong>`
  }
  if (format & IS_ITALIC) {
    result = `<em>${result}</em>`
  }
  if (format & IS_UNDERLINE) {
    result = `<u>${result}</u>`
  }
  if (format & IS_STRIKETHROUGH) {
    result = `<s>${result}</s>`
  }

  return result
}

/**
 * Escapes HTML special characters
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}
