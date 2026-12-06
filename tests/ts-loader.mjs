import { register } from "node:module";
import { pathToFileURL } from "node:url";

const loaderSource = `
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && !specifier.endsWith(".ts")) {
      return nextResolve(specifier + ".ts", context);
    }
    if (!specifier.endsWith(".js") && specifier.includes("/")) {
      return nextResolve(specifier + ".js", context);
    }
    throw err;
  }
}
`;

register(
  `data:text/javascript,${encodeURIComponent(loaderSource)}`,
  pathToFileURL("./")
);
