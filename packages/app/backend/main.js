// tinyjs backend — full system access via txiki.js (the 'tjs' global).
// Every api method is callable from the page: await tiny.api.call('hello', {...})
export const api = {
  hello: async ({ name }) => "hi " + name + " — from the backend",
};

export function init(app) {
  // window is up; push events with app.push('event', data)
}
