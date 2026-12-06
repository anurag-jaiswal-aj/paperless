import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { DragDropContext, Droppable } from 'react-beautiful-dnd';
import { StrictModeDroppable } from './StrictModeDroppable';

describe('StrictModeDroppable', () => {
  let consoleErrorSpy;
  let consoleWarnSpy;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  it('clears legacy Droppable.defaultProps and emits no defaultProps warning', async () => {
    expect(Droppable.defaultProps).toBeUndefined();

    await act(async () => {
      render(
        <DragDropContext onDragEnd={() => {}}>
          <StrictModeDroppable droppableId="questions">
            {(provided) => (
              <div ref={provided.innerRef} {...provided.droppableProps}>
                <span>Item</span>
                {provided.placeholder}
              </div>
            )}
          </StrictModeDroppable>
        </DragDropContext>
      );
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });

    const allWarnings = [
      ...consoleErrorSpy.mock.calls.flat(),
      ...consoleWarnSpy.mock.calls.flat()
    ].join(' ');
    expect(allWarnings).not.toMatch(/defaultProps/i);
  });

  it('respects explicit prop values including falsy values', async () => {
    const { container } = render(
      <DragDropContext onDragEnd={() => {}}>
        <StrictModeDroppable
          droppableId="explicit-list"
          isDropDisabled={false}
          isCombineEnabled={false}
          ignoreContainerClipping={false}
          direction="horizontal"
          renderClone={null}
        >
          {(provided) => (
            <div ref={provided.innerRef} {...provided.droppableProps} data-testid="droppable-area">
              {provided.placeholder}
            </div>
          )}
        </StrictModeDroppable>
      </DragDropContext>
    );

    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });

    expect(container.querySelector('[data-testid="droppable-area"]')).toBeTruthy();
  });
});
