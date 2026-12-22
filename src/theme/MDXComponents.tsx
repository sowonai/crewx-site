import MDXComponents from '@theme-original/MDXComponents';
import StoryVideo from '@site/src/components/StoryVideo';

/**
 * Components that blog posts and docs can use without an import line.
 * `<StoryVideo />` shows the CrewX intro video (poster first, YouTube on click).
 */
export default {
  ...MDXComponents,
  StoryVideo,
};
