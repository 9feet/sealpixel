import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import CustomizePane from '../../components/CustomizePane.vue';
import LiveEditor from '../../components/LiveEditor.vue';
import PhoneFrame from '../../components/PhoneFrame.vue';
import StackBlitzEmbed from '../../components/StackBlitzEmbed.vue';
import './custom.css';

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('LiveEditor', LiveEditor);
    app.component('CustomizePane', CustomizePane);
    app.component('PhoneFrame', PhoneFrame);
    app.component('StackBlitzEmbed', StackBlitzEmbed);
  },
} satisfies Theme;
