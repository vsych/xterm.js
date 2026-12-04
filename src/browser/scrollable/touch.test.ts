/**
 * Copyright (c) 2026 The xterm.js authors. All rights reserved.
 * @license MIT
 */

import jsdom = require('jsdom');
import { assert } from 'chai';
import { EventType, Gesture, IGestureEvent } from './touch';

interface IFakeTouch {
  identifier: number;
  target: EventTarget;
  pageX: number;
  pageY: number;
  clientX: number;
  clientY: number;
}

function touchList(touches: IFakeTouch[]): any {
  return { length: touches.length, item: (i: number) => touches[i] };
}

function touchEvent(touches: IFakeTouch[], defaultPrevented: boolean = false): any {
  return {
    touches: touchList(touches),
    targetTouches: touchList(touches),
    changedTouches: touchList(touches),
    defaultPrevented,
    preventDefault(): void { this.defaultPrevented = true; },
    stopPropagation(): void {}
  };
}

describe('Gesture', () => {
  let dom: jsdom.JSDOM;
  let target: HTMLElement;
  let gesture: any;
  let events: IGestureEvent[];
  let frames: (() => void)[];
  let fakeWindow: Window;
  let now: number;
  const realNow = Date.now;
  const g = globalThis as any;
  let savedDocument: unknown;
  let savedNode: unknown;

  beforeEach(() => {
    dom = new jsdom.JSDOM('');
    // Gesture builds its events from the global document and checks targets
    // with the global Node, both of which only a browser has.
    savedDocument = g.document;
    savedNode = g.Node;
    g.document = dom.window.document;
    g.Node = dom.window.Node;
    now = 1000;
    Date.now = () => now;

    target = dom.window.document.createElement('div');
    dom.window.document.body.appendChild(target);
    events = [];
    for (const type of [EventType.START, EventType.CHANGE, EventType.TAP, EventType.END, EventType.CONTEXT_MENU]) {
      target.addEventListener(type, e => events.push(e as unknown as IGestureEvent));
    }
    frames = [];
    fakeWindow = { requestAnimationFrame: (cb: () => void) => { frames.push(cb); return frames.length; } } as any;

    gesture = new (Gesture as any)();
    gesture._targets.push(target);
  });

  afterEach(() => {
    gesture.dispose();
    Date.now = realNow;
    g.document = savedDocument;
    g.Node = savedNode;
  });

  function at(clientX: number, clientY: number): IFakeTouch {
    // Scrolled by 1000px, so a page coordinate is never mistaken for a client one.
    return { identifier: 1, target, pageX: clientX, pageY: clientY + 1000, clientX, clientY };
  }

  function ofType(type: string): IGestureEvent[] {
    return events.filter(e => e.type === type);
  }

  it('should report a tap at the client position of the touch', () => {
    gesture._handleTouchStart(touchEvent([at(42, 84)]));
    now += 50;
    gesture._handleTouchEnd(fakeWindow, touchEvent([at(42, 84)]));
    const taps = ofType(EventType.TAP);
    assert.equal(taps.length, 1);
    assert.equal(taps[0].clientX, 42);
    assert.equal(taps[0].clientY, 84);
    assert.equal(taps[0].pageY, 1084);
  });

  it('should not report a tap for a touchend an earlier listener took', () => {
    gesture._handleTouchStart(touchEvent([at(42, 84)]));
    now += 50;
    gesture._handleTouchEnd(fakeWindow, touchEvent([at(42, 84)], true));
    assert.equal(ofType(EventType.TAP).length, 0);
    // The touch still ends — Gesture's per-touch record is cleared either way.
    assert.equal(ofType(EventType.END).length, 1);
    assert.deepEqual(Object.keys(gesture._activeTouches), []);
  });

  it('should position finger-down changes at the touch', () => {
    gesture._handleTouchStart(touchEvent([at(40, 300)]));
    now += 10;
    gesture._handleTouchMove(touchEvent([at(40, 250)]));
    const changes = ofType(EventType.CHANGE);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].translationY, -50);
    assert.equal(changes[0].clientX, 40);
    assert.equal(changes[0].clientY, 250);
  });

  it('should position inertia changes where the finger lifted', () => {
    gesture._handleTouchStart(touchEvent([at(40, 400)]));
    for (const y of [350, 300, 250]) {
      now += 10;
      gesture._handleTouchMove(touchEvent([at(40, y)]));
    }
    now += 10;
    gesture._handleTouchEnd(fakeWindow, touchEvent([at(40, 250)]));
    events = [];

    // Run the momentum out, frame by frame.
    for (let i = 0; i < 100 && frames.length; i++) {
      now += 16;
      frames.shift()!();
    }
    const inertia = ofType(EventType.CHANGE);
    assert.isAbove(inertia.length, 1);
    assert.isBelow(inertia[0].translationY, 0);
    for (const e of inertia) {
      assert.equal(e.clientX, 40);
      assert.equal(e.clientY, 250);
      assert.equal(e.pageY, 1250);
    }
    // ... and it stops.
    assert.equal(frames.length, 0);
  });
});
