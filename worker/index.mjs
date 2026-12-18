import { handleRequest } from './http.js';

export default {
  fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  }
};

export { handleRequest };
