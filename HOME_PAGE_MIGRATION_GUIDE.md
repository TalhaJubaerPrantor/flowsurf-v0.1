# Home Page Migration Guide

This guide will help you replicate the home page in another project.

## Files to Copy

### 1. Component Files
Copy these files to your new project:

- `components/HomeContent.tsx` - Main home page component
- `components/Logo.tsx` - Logo component
- `components/Navbar/Navbar.tsx` - Navigation bar component

### 2. SVG Assets
Copy these SVG files to your `public/` folder:

- `public/top-banner.svg`
- `public/2nd-banner.svg`
- `public/3rd-banner.svg`
- `public/4th-banner.svg`
- `public/5th-banner.svg`
- `public/6th-banner.svg`
- `public/7th-banner.svg`
- `public/8th-banner.svg`

### 3. Logo Image
Copy this image to your `public/` folder:

- `public/logo_lightmode.png` (or update the path in Logo.tsx if you use a different logo)

## Dependencies Required

### NPM Packages
Ensure these packages are installed in your new project:

```bash
npm install next react react-dom
npm install lucide-react  # For icons (Menu, X)
```

### Font Configuration

#### In `app/layout.tsx`:
Add these font imports and configurations:

```typescript
import { Caveat, Outfit } from "next/font/google";

const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
});

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

// Add to the body className:
className={`${caveat.variable} ${outfit.variable} ...`}
```

#### In `app/globals.css` (or your main CSS file):
Add these CSS variables:

```css
:root {
  --font-caveat: var(--font-caveat), "Caveat", cursive;
  --font-outfit: var(--font-outfit), "Outfit", sans-serif;
}
```

## Path Aliases

Ensure your `tsconfig.json` or `jsconfig.json` has the `@/` alias configured:

```json
{
  "compilerOptions": {
    "paths": {
      "@/*": ["./*"]
    }
  }
}
```

Or update the import paths in `HomeContent.tsx` to match your project structure.

## Usage

In your page file (e.g., `app/page.tsx` or `pages/index.tsx`):

```tsx
import HomeContent from "@/components/HomeContent";

export default function Home() {
  return <HomeContent />;
}
```

## Notes

1. **Tailwind CSS**: The component uses Tailwind CSS classes. Ensure Tailwind is configured in your project.

2. **Next.js Image**: The component uses `next/image`. If you're not using Next.js, replace `Image` from `next/image` with a regular `<img>` tag or your framework's image component.

3. **Router**: The component imports `useRouter` from `next/navigation`. If you're using a different routing solution, you may need to adjust or remove router-related code.

4. **Styling**: The component uses inline styles with CSS variables for fonts. Make sure the font CSS variables are properly set up.

5. **Responsive Design**: The component is responsive and uses Tailwind's responsive breakpoints (`md:`, etc.).

## Customization

After copying, you can customize:
- Logo image path in `Logo.tsx`
- Social media links URLs in `HomeContent.tsx`
- Navigation links in `Navbar.tsx`
- Colors and spacing using Tailwind classes
- Font sizes and styles

## Checklist

- [ ] Copy `HomeContent.tsx`
- [ ] Copy `Logo.tsx`
- [ ] Copy `Navbar/Navbar.tsx`
- [ ] Copy all SVG banner files to `public/`
- [ ] Copy logo image to `public/`
- [ ] Install required npm packages
- [ ] Configure fonts in `layout.tsx`
- [ ] Add font CSS variables to `globals.css`
- [ ] Configure path aliases (`@/`)
- [ ] Import and use `HomeContent` in your page
- [ ] Test the page and adjust paths/styling as needed

