import type { ComponentProps } from 'react'
import { Button } from './Button'
import { cn } from './cn'

export function IconButton({ className, size = 'md', ...props }: ComponentProps<typeof Button>) {
  return <Button size={size} className={cn(size === 'sm' ? 'w-6.5 px-0' : 'w-7.5 px-0', className)} {...props} />
}
