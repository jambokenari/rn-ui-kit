# @marcodamian/rn-ui-kit

A reusable UI component library for React Native with TypeScript support.

## Installation

```bash
npm install @marcodamian/rn-ui-kit
# or
yarn add @marcodamian/rn-ui-kit
```

## Components

### Button

```tsx
import { Button } from '@marcodamian/rn-ui-kit';

<Button
  title="Get Started"
  onPress={() => console.log('pressed')}
  variant="primary"
  size="medium"
/>

// Variants: primary | secondary | outline | danger | ghost
// Sizes: small | medium | large
```

### Card

```tsx
import { Card } from '@marcodamian/rn-ui-kit';

<Card title="Card Title" subtitle="Subtitle text" variant="elevated">
  <Text>Card content goes here</Text>
</Card>

// Variants: elevated | outlined | filled
```

### Input

```tsx
import { Input } from '@marcodamian/rn-ui-kit';

<Input
  label="Email"
  placeholder="you@example.com"
  variant="outlined"
  required
  error={errors.email}
  leftIcon={<MailIcon />}
/>

// Variants: default | filled | outlined
```

### Modal

```tsx
import { Modal } from '@marcodamian/rn-ui-kit';

<Modal
  visible={isVisible}
  onClose={() => setVisible(false)}
  title="Confirm Action"
  size="medium"
  footer={<Button title="Confirm" onPress={handleConfirm} />}
>
  <Text>Are you sure you want to proceed?</Text>
</Modal>

// Sizes: small | medium | large | full
```

## Theme

Access the design tokens directly:

```tsx
import { colors, typography } from '@marcodamian/rn-ui-kit';

const style = {
  color: colors.primary,
  ...typography.h1,
};
```

## Development

```bash
npm install
npm run build
npm test
```

## License

MIT © [Marco Damian](https://github.com/marcodamian)
