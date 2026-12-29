const local = (date) => {
  const [y, m, d] = date.split('-');
  return new Date(y, m - 1, d);
};
export const day = (date, options) => local(date).toLocaleDateString('en-US', options);
export const longDay = (date) => day(date, { weekday: 'long', month: 'long', day: 'numeric' });
export const shortDay = (date) => day(date, { weekday: 'short', month: 'short', day: 'numeric' });
export const month = (date) => day(date, { month: 'short' });
export const dayNumber = (date) => day(date, { day: 'numeric' });

const minutes = (time) => time.split(':').reduce((h, m) => h * 60 + Number(m), 0);
const show = (total) => {
  const all = (total + 1440) % 1440;
  const h = Math.floor(all / 60);
  return `${h % 12 || 12}:${String(all % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
export const clock = (time, plus = 0) => show(minutes(time) + plus);
export const hours = (event) => `${clock(event.start)} to ${clock(event.end)}`;
export const arriveBy = (event) => clock(event.start, -event.arrive_minutes);

/** The index of the next event that isn't over, or the last one. */
export const upcoming = (events, today) => {
  const i = events.findIndex((e) => e.date >= today);
  return i < 0 ? events.length - 1 : i;
};
