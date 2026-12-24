import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-xl text-sm font-semibold ring-offset-background transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'border-2 border-foreground/80 bg-primary text-primary-foreground shadow-[2px_3px_0_0_hsl(var(--foreground)/0.8)] hover:-translate-y-0.5 hover:shadow-[3px_5px_0_0_hsl(var(--foreground)/0.8)] active:translate-y-0 active:shadow-[1px_1px_0_0_hsl(var(--foreground)/0.8)]',
        destructive:
          'border-2 border-foreground/70 bg-destructive text-destructive-foreground shadow-[2px_3px_0_0_hsl(var(--foreground)/0.7)] hover:-translate-y-0.5 active:translate-y-0',
        outline:
          'border-2 border-foreground/25 bg-card text-foreground shadow-[2px_2px_0_0_hsl(var(--foreground)/0.1)] hover:-translate-y-0.5 hover:border-foreground/55 hover:bg-accent/50 hover:text-accent-foreground hover:shadow-[3px_3px_0_0_hsl(var(--foreground)/0.14)] active:translate-y-0',
        secondary:
          'border-2 border-transparent bg-secondary text-secondary-foreground hover:border-foreground/20 hover:bg-secondary/70',
        ghost: 'border-2 border-transparent hover:bg-accent/60 hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 rounded-lg px-3',
        lg: 'h-11 rounded-xl px-7 text-[15px]',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
