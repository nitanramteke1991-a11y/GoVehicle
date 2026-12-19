import { handleRequest } from './http.mjs';

export default {
  fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  }
};

export { handleRequest };
