#!/usr/bin/env node
import { rmSync } from 'node:fs'
import path from 'node:path'

rmSync(path.resolve(import.meta.dirname, '../dist'), { recursive: true, force: true })
