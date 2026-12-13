/// <reference types="vite/client" />
import 'reflect-metadata';
import 'dotenv/config';
import { listen } from '@pollium/readable/app/Application';
import { readable } from '@pollium/readable/app/readable';

listen(readable({ modules: import.meta.glob('./modules/*/*/*.ts') }));
