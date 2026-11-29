// Runs the seed on its own thread, so the web server stays open while it fills the database.
import { seed } from './seed.js';

seed();
