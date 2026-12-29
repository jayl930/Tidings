/**
 * How a picture of an email gives way to the email itself. The page has no
 * layout here: where the texts stand is said by the test. In a real browser:
 * e2e/v2-give-way.mjs.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { Sched } from '../sim/sched';
import { EmailStill, STILL_ID } from './emailStill';
import { GIVE_MS, LATE_MS } from './giveWay';

/** An email with two messages is up, as far down as `down`, and a picture of it is over it. The texts stand 100 and 900px down in what scrolls, those of the email `off` further. A picture in the mail (`img`) stands for the line that is read, 400px down in its text; in the email `line` further, and `high`. */
function page({ down = 0, asRead = true } = {}) {
  const sched = new Sched();
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = '<div class="nH bkK"><div class="nH"><div class="AO"><div class="Tm"><div class="aeF"><div role="main"><h2 class="hP">Subject</h2><div class="a3s">One<img src="line"></div><div class="a3s">Two</div></div></div></div></div></div></div>';
  const state = { off: 0, line: 0, high: 20, at: 400, rise: 0, asked: 0, longest: 10_000 };
  const tops = new WeakMap<Element, number>();
  const proto = doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
  Object.defineProperty(proto, 'scrollTop', { configurable: true, get: function (this: Element) { return tops.get(this) ?? 0; }, set: function (this: Element, v: number) { tops.set(this, Math.min(v, this.closest('#' + STILL_ID) ? v : state.longest)); } });
  proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    const box = (top: number, height: number): DOMRect => ({ top, bottom: top + height, left: 0, right: 500, width: 500, height }) as DOMRect;
    if (this.matches('img')) {
      const { top } = this.parentElement!.getBoundingClientRect();
      return this.closest('#' + STILL_ID) ? box(top + state.at, 20) : box(top + state.at + state.line, state.high);
    }
    if (!this.matches('.a3s')) return box(64, 800);
    const still = this.closest('#' + STILL_ID);
    const at = [...this.parentElement!.querySelectorAll('.a3s')].indexOf(this);
    return box(64 + (at ? 900 : 100) + (still ? state.rise : state.off) - this.closest('.Tm')!.scrollTop, 780);
  };
  const env = {
    doc,
    now: () => sched.now,
    after: (ms: number, fn: () => void) => {
      let on = true;
      sched.after(ms, () => on && fn());
      return () => void (on = false);
    },
  };
  const still: EmailStill = new EmailStill(env, () => void (state.asked++, still.gives() && still.drop()));
  const email = doc.querySelector<HTMLElement>('.Tm')!;
  email.scrollTop = down;
  still.show({ asRead });
  const picture = doc.querySelector<HTMLElement>(`#${STILL_ID} .Tm`)!;
  // (Gmail opens an email at its top.)
  email.scrollTop = 0;
  return { sched, doc, state, still, email, picture };
}

describe('the picture of an email gives way to it', () => {
  it('at once where it stands just so', () => {
    const p = page();
    expect([p.still.gives(), p.state.asked]).toEqual([true, 0]);
  });

  it('once its text is where the picture has it: until then the picture stays', () => {
    const p = page();
    p.state.off = -88;
    expect(p.still.gives()).toBe(false);
    p.sched.advance(100);
    expect(p.still.on).toBe(true);
    p.state.off = 0;
    p.sched.advance(20);
    expect(p.still.on).toBe(false);
  });

  it('and once the picture has come to its own place', () => {
    const p = page();
    p.state.rise = 12;
    expect(p.still.gives()).toBe(false);
    p.state.rise = 0.5;
    p.sched.advance(20);
    expect(p.still.on).toBe(false);
  });

  it('nor does it go in the middle of its way in, from the side or from below', () => {
    for (const [part, off] of [['.AO', '3px 0px'], ['.aeF', '0px 0.6px']] as const) {
      const p = page();
      const moves = p.picture.closest('#' + STILL_ID)!.querySelector<HTMLElement>(part)!;
      moves.style.setProperty('translate', off);
      expect(p.still.gives(), off).toBe(false);
      p.sched.advance(100);
      expect(p.still.on, off).toBe(true);
      moves.style.removeProperty('translate');
      p.sched.advance(20);
      expect(p.still.on, off).toBe(false);
    }
  });

  it('but the user does not wait for it for long', () => {
    const p = page();
    p.state.off = 40;
    expect(p.still.gives()).toBe(false);
    p.sched.advance(GIVE_MS - 30);
    expect(p.still.on).toBe(true);
    p.sched.advance(50);
    expect(p.still.on).toBe(false);
    // The time counts anew when Gmail left the email once more.
    const q = page();
    q.state.off = 40;
    q.still.gives();
    q.sched.advance(200);
    q.still.waits();
    q.sched.advance(1000);
    expect([q.still.on, q.still.gives()]).toEqual([true, false]);
  });

  it('the line the user reads counts, and not only where its message begins: a picture above it is still to come', () => {
    const p = page({ down: 300 });
    p.state.line = -262;
    expect(p.still.gives()).toBe(false);
    p.sched.advance(GIVE_MS + 300);
    expect(p.still.on).toBe(true);
    p.state.line = 0;
    p.sched.advance(20);
    expect([p.still.on, p.email.scrollTop]).toEqual([false, 300]);
  });

  it('a line behind the bar over the email is not one the user reads', () => {
    const p = page({ down: 830 });
    // (The last lines of the first message stand behind the bar, 60px high: the user sees the second one.)
    Object.defineProperty(p.picture, 'clientTop', { value: 60 });
    Object.assign(p.state, { at: 740, line: -262 });
    expect(p.still.gives()).toBe(true);
  });

  it('a picture the user sees first is still to come in the email: it has no height, and says nothing about what is below it', () => {
    const p = page({ down: 480 });
    p.state.high = 0;
    expect(p.still.gives()).toBe(false);
    p.sched.advance(GIVE_MS + 700);
    expect(p.still.on).toBe(true);
    p.state.high = 20;
    p.sched.advance(20);
    expect([p.still.on, p.email.scrollTop]).toEqual([false, 480]);
    // Two seconds are the end of it here too.
    const q = page({ down: 480 });
    q.state.high = 0;
    q.still.gives();
    q.sched.advance(LATE_MS + 30);
    expect(q.still.on).toBe(false);
  });

  it('a picture in the mail that never comes: the email is there after two seconds, with the line where it was', () => {
    const p = page({ down: 300 });
    p.state.line = -262;
    p.still.gives();
    p.sched.advance(LATE_MS - 30);
    expect(p.still.on).toBe(true);
    p.sched.advance(50);
    expect([p.still.on, p.email.scrollTop]).toEqual([false, 38]);
    // (At its top it is at its top.)
    const q = page();
    q.state.line = 50;
    q.still.gives();
    q.sched.advance(LATE_MS + 20);
    expect([q.still.on, q.email.scrollTop]).toEqual([false, 0]);
  });

  it('those two seconds count from the moment the picture came, however long Gmail was away from the email: but what stands above its text always gets its time', () => {
    const p = page({ down: 300 });
    p.sched.advance(1200);
    p.state.line = -262;
    p.still.gives();
    p.sched.advance(LATE_MS - 1200 - 30);
    expect(p.still.on).toBe(true);
    p.sched.advance(50);
    expect([p.still.on, p.email.scrollTop]).toEqual([false, 38]);
    const q = page({ down: 300 });
    q.sched.advance(2500);
    q.state.line = -262;
    q.still.gives();
    q.sched.advance(GIVE_MS - 30);
    expect(q.still.on).toBe(true);
    q.sched.advance(50);
    expect([q.still.on, q.email.scrollTop]).toEqual([false, 38]);
  });

  it('its pictures are loaded anew: until they are, each has the size it has in the email', () => {
    const p = page();
    const its = p.doc.querySelector<HTMLElement>(`#${STILL_ID} img`)!;
    expect([its.style.width, its.style.height, p.email.querySelector('img')!.getAttribute('style')]).toEqual(['500px', '20px', null]);
  });

  it('the wheel that turns as that time is over is not broken off', () => {
    const p = page({ down: 300 });
    p.state.off = 40;
    p.still.gives();
    for (let ms = 0; ms < GIVE_MS + 150; ms += 15) (p.picture.scrollTop += 5), p.sched.advance(15);
    expect(p.still.on).toBe(true);
    p.sched.advance(30);
    expect(p.still.on).toBe(false);
  });

  it('it is as far down as the picture: where it was read, and where the user scrolled that', () => {
    const p = page({ down: 300 });
    expect([p.still.gives(), p.email.scrollTop]).toEqual([true, 300]);
    const q = page({ down: 300, asRead: false });
    expect(q.picture.scrollTop).toBe(0);
    q.state.off = -88;
    q.still.gives();
    // The wheel turns: as long as it does the picture stays.
    for (const top of [80, 160, 240]) {
      q.picture.scrollTop = top;
      q.state.off = 0;
      q.sched.advance(15);
      expect([q.still.on, q.email.scrollTop]).toEqual([true, top]);
    }
    q.sched.advance(15);
    expect([q.still.on, q.email.scrollTop]).toEqual([false, 240]);
  });

  it('an email that is not all there yet does not go as far down: the picture stays for that too', () => {
    const p = page({ down: 1200 });
    p.state.longest = 500;
    expect(p.still.gives()).toBe(false);
    p.state.longest = 5000;
    p.sched.advance(20);
    expect([p.still.on, p.email.scrollTop]).toEqual([false, 1200]);
  });

  it('what counts is the text the user sees, not one further up', () => {
    const p = page({ down: 890 });
    // (The first message ends above: its place is nothing to anybody.)
    const [one] = p.email.querySelectorAll<HTMLElement>('.a3s');
    one!.getBoundingClientRect = () => ({ top: -500, bottom: -100 }) as DOMRect;
    expect(p.still.gives()).toBe(true);
  });
});
