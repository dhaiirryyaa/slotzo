import {createRoot} from 'react-dom/client'
import RotatingText from './RotatingText.jsx'

export function rotate(node,texts,remember){
  const root=createRoot(node)
  root.render(<RotatingText texts={texts} effect="slide" direction="up"
    highlight highlightColor="#c1fc43" staggerFrom="last" staggerDuration={0.011}
    splitLevelClassName="factMask" rotationInterval={3200} onNext={i=>remember(texts[i])}/>)
  return ()=>root.unmount()
}
