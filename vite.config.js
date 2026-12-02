import { defineConfig } from 'vite';

// 깃허브 페이지는 /저장소이름/ 아래에서 서비스되니까 상대 경로로 빌드한다는 뜻
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
