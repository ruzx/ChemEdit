// Obsidian adds setCssStyles to HTMLElement; shared code checks for it at run time.
interface HTMLElement { setCssStyles?(s: Partial<CSSStyleDeclaration>): void }
