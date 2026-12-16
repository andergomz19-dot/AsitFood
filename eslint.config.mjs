import { FlatCompat } from '@eslint/eslintrc';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
const compat=new FlatCompat({baseDirectory:dirname(fileURLToPath(import.meta.url))});
export default [{ignores:['.next/**','node_modules/**','next-env.d.ts','playwright-report/**','test-results/**']},...compat.extends('next/core-web-vitals','next/typescript'),{rules:{'@next/next/no-img-element':'off'}}];
