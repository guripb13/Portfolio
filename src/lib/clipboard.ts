/** Copies text to the clipboard, with a fallback for browsers without the Clipboard API. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to the legacy method.
  }

  let textarea: HTMLTextAreaElement | undefined
  const previous = document.activeElement as HTMLElement | null
  try {
    textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.setAttribute('aria-hidden', 'true')
    // Top-left and tiny: focusing it must not scroll the page. 16px stops iOS from zooming in on focus.
    textarea.style.position = 'fixed'
    textarea.style.top = '0'
    textarea.style.left = '0'
    textarea.style.width = '1px'
    textarea.style.height = '1px'
    textarea.style.padding = '0'
    textarea.style.border = '0'
    textarea.style.opacity = '0'
    textarea.style.fontSize = '16px'
    // The page sets user-select: none on everything, and iOS then refuses to select the text of this field
    textarea.style.setProperty('user-select', 'text')
    textarea.style.setProperty('-webkit-user-select', 'text')
    document.body.appendChild(textarea)
    textarea.focus({ preventScroll: true })
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea?.remove()
    // Hand the focus back to where it was (the Copy button), without moving the page
    previous?.focus?.({ preventScroll: true })
  }
}
