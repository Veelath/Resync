/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createClient } from '@supabase/supabase-js';

// Optional chaining: under Node (the unit tests) import.meta.env is undefined; in the app it is always set by Vite.
const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '[Resync] VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is not set. ' +
    'Auth and history features will be unavailable. ' +
    'Add these to your .env file.'
  );
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key'
);
