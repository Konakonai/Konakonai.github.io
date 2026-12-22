import { build } from './models.js';
onmessage = ({ data: names }) => { for (const name of names) { const mesh = build(name); postMessage({ name, ...mesh }, [mesh.vertices, mesh.index]); } };
