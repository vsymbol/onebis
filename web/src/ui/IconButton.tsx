import type { ComponentProps } from 'react'
import { Button } from './Button'
import { cn } from './cn'

export function IconButton({ className, size = 'md', variant = 'ghost', ...props }: ComponentProps<typeof Button>) {
  return <Button size={size} variant={variant} className={cn(size === 'sm' ? 'w-6.5 px-0' : 'w-7.5 px-0', className)} {...props} />
}
