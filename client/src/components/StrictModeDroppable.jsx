import { useEffect, useState } from 'react';
import { Droppable } from 'react-beautiful-dnd';

// Clear legacy defaultProps on react-beautiful-dnd's memoized Droppable to prevent
// React 18.3+ deprecation warnings while preserving identical default behavior.
if (Droppable.defaultProps) {
  delete Droppable.defaultProps;
}

const defaultGetContainerForClone = () => document.body;

export const StrictModeDroppable = ({
  children,
  mode = 'standard',
  type = 'DEFAULT',
  isDropDisabled = false,
  isCombineEnabled = false,
  direction = 'vertical',
  ignoreContainerClipping = false,
  renderClone = null,
  getContainerForClone = defaultGetContainerForClone,
  ...props
}) => {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const animation = requestAnimationFrame(() => setEnabled(true));
    return () => {
      cancelAnimationFrame(animation);
      setEnabled(false);
    };
  }, []);
  if (!enabled) {
    return null;
  }
  return (
    <Droppable
      mode={mode}
      type={type}
      isDropDisabled={isDropDisabled}
      isCombineEnabled={isCombineEnabled}
      direction={direction}
      ignoreContainerClipping={ignoreContainerClipping}
      renderClone={renderClone}
      getContainerForClone={getContainerForClone}
      {...props}
    >
      {children}
    </Droppable>
  );
};
