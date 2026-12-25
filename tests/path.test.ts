import { describe, expect, it } from 'vitest';
import {
  appendSuffixToFileName,
  buildGitHubUrls,
  buildImagesRepoPath,
  encodeRepoPath,
  estimateBase64ByteLength,
  formatBytes,
  isImageFileName,
  parseRepoSlug,
  sanitizeFileName,
  stripBase64DataUrlPrefix,
  UPLOAD_FOLDER,
} from '../src/utils/path';

describe('path utilities', () => {
  it('identifies image filenames correctly', () => {
    expect(isImageFileName('hero.png')).toBe(true);
    expect(isImageFileName('photo.JPEG')).toBe(true);
    expect(isImageFileName('icon.svg')).toBe(true);
    expect(isImageFileName('README.md')).toBe(false);
  });

  it('parses owner/repo slugs and GitHub URLs', () => {
    expect(parseRepoSlug('octocat/assets')).toEqual({ owner: 'octocat', repo: 'assets' });
    expect(parseRepoSlug('https://github.com/octocat/assets.git')).toEqual({
      owner: 'octocat',
      repo: 'assets',
    });
    expect(parseRepoSlug('https://github.com/octocat/assets/')).toEqual({
      owner: 'octocat',
      repo: 'assets',
    });
    expect(parseRepoSlug('invalid')).toBeNull();
  });

  it('sanitizes filenames and preserves valid image extensions', () => {
    expect(sanitizeFileName('My Photo (1).PNG')).toBe('My-Photo-1.png');
    expect(sanitizeFileName('path/to/banner.webp')).toBe('banner.webp');
    expect(sanitizeFileName('README.txt', 'jpg')).toBe('README.jpg');
  });

  it('always builds paths under the images/ folder', () => {
    expect(UPLOAD_FOLDER).toBe('images');
    expect(buildImagesRepoPath('Hero Image.png')).toBe('images/Hero-Image.png');
    expect(buildImagesRepoPath('../../etc/photo.jpg')).toBe('images/photo.jpg');
    expect(appendSuffixToFileName('photo.jpg', '123')).toBe('photo-123.jpg');
    expect(encodeRepoPath('images/my file.png')).toBe('images/my%20file.png');
  });

  it('builds GitHub HTML, raw, jsDelivr CDN, relative path, and Markdown outputs', () => {
    const urls = buildGitHubUrls({
      owner: 'octocat',
      repo: 'media',
      branch: 'main',
      path: 'images/shot 1.png',
    });
    expect(urls.htmlUrl).toBe('https://github.com/octocat/media/blob/main/images/shot%201.png');
    expect(urls.rawUrl).toBe(
      'https://raw.githubusercontent.com/octocat/media/main/images/shot%201.png'
    );
    expect(urls.cdnUrl).toBe(
      'https://cdn.jsdelivr.net/gh/octocat/media@main/images/shot%201.png'
    );
    expect(urls.markdown).toBe(
      '![shot 1.png](https://raw.githubusercontent.com/octocat/media/main/images/shot%201.png)'
    );
    expect(urls.relativePath).toBe('./images/shot 1.png');
    expect(urls.relativeMarkdown).toBe('![shot 1.png](./images/shot%201.png)');
  });

  it('strips data URL prefixes and estimates byte length', () => {
    const rawBase64 = 'SGVsbG8='; // "Hello" = 5 bytes
    expect(stripBase64DataUrlPrefix(`data:image/png;base64,${rawBase64}`)).toBe(rawBase64);
    expect(estimateBase64ByteLength(rawBase64)).toBe(5);
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});
