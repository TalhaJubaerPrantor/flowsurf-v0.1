// Simplified version of use-toast for immediate usage

type ToastProps = {
    title?: string
    description?: string
    variant?: 'default' | 'destructive'
}

export function useToast() {
    const toast = ({ title, description, variant }: ToastProps) => {
        console.log(`Toast: ${title} - ${description} (${variant})`)
        // In a real app, this would add to a context
        // For now, we'll just log it and maybe show a browser alert if it's an error
        if (variant === 'destructive') {
            // alert(`${title}: ${description}`)
        }
    }

    return { toast }
}
