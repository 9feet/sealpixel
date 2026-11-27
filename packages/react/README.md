# @sealpixel/react

```tsx
import { SealpixelEditor, type SealpixelEditorProps } from '@sealpixel/react';
import { useState } from 'react';

export function Editor({ file }: { file: File }) {
  const [saved, setSaved] = useState<SealpixelEditorProps['editLog']>();
  return <SealpixelEditor src={file} editLog={saved} onChange={(e) => setSaved(e.detail)} />;
}
```
