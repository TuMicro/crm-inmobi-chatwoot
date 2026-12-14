import { shallowMount } from '@vue/test-utils';
import { useAlert } from 'dashboard/composables';
import fileUploadMixin from 'dashboard/mixins/fileUploadMixin';
import { checkFileSizeLimit } from 'shared/helpers/FileHelper';
import { reactive } from 'vue';

vi.mock('shared/helpers/FileHelper', () => ({
  checkFileSizeLimit: vi.fn(),
  resolveMaximumFileUploadSize: vi.fn(value => Number(value) || 40),
  DEFAULT_MAXIMUM_FILE_UPLOAD_SIZE: 40,
}));

vi.mock('activestorage', () => ({
  DirectUpload: vi.fn().mockImplementation(() => ({
    create: vi.fn(),
  })),
}));

vi.mock('dashboard/composables', () => ({
  useAlert: vi.fn(),
}));

describe('FileUploadMixin', () => {
  let wrapper;
  let mockGlobalConfig;
  let mockCurrentChat;
  let mockCurrentUser;

  beforeEach(() => {
    mockGlobalConfig = reactive({
      directUploadsEnabled: true,
      maximumFileUploadSize: 40,
    });

    mockCurrentChat = reactive({
      id: 456,
    });

    mockCurrentUser = reactive({
      access_token: 'token',
    });

    wrapper = shallowMount({
      mixins: [fileUploadMixin],
      data() {
        return {
          globalConfig: mockGlobalConfig,
          currentChat: mockCurrentChat,
          currentUser: mockCurrentUser,
          isATwilioSMSChannel: false,
        };
      },
      methods: {
        attachFile: vi.fn(),
        showAlert: vi.fn(),
        $t: msg => msg,
      },
      template: '<div />',
    });
  });

  it('should call onDirectFileUpload when direct uploads are enabled', () => {
    wrapper.vm.onDirectFileUpload = vi.fn();
    wrapper.vm.onFileUpload({});
    expect(wrapper.vm.onDirectFileUpload).toHaveBeenCalledWith({});
  });

  it('should call onIndirectFileUpload when direct uploads are disabled', () => {
    wrapper.vm.globalConfig.directUploadsEnabled = false;
    wrapper.vm.onIndirectFileUpload = vi.fn();
    wrapper.vm.onFileUpload({});
    expect(wrapper.vm.onIndirectFileUpload).toHaveBeenCalledWith({});
  });

  describe('onDirectFileUpload', () => {
    it('returns early if no file is provided', () => {
      const returnValue = wrapper.vm.onDirectFileUpload(null);
      expect(returnValue).toBeUndefined();
    });

    it('shows an alert if the file size exceeds the maximum limit', () => {
      const fakeFile = { size: 999999999 };
      checkFileSizeLimit.mockReturnValue(false); // Mock exceeding file size
      wrapper.vm.onDirectFileUpload(fakeFile);
      expect(useAlert).toHaveBeenCalledWith(expect.any(String));
    });
  });

  describe('onIndirectFileUpload', () => {
    it('returns early if no file is provided', () => {
      const returnValue = wrapper.vm.onIndirectFileUpload(null);
      expect(returnValue).toBeUndefined();
    });

    it('shows an alert if the file size exceeds the maximum limit', () => {
      const fakeFile = { size: 999999999 };
      checkFileSizeLimit.mockReturnValue(false); // Mock exceeding file size
      wrapper.vm.onIndirectFileUpload(fakeFile);
      expect(useAlert).toHaveBeenCalledWith(expect.any(String));
    });
  });

  // [turuta] Una foto o un video que pesa de mas no se rechaza si quien usa
  // el mixin (ReplyBox) lo manda a preparar a nuestra API.
  describe('[turuta] un archivo que pesa de mas', () => {
    const conPreparar = seHaceCargo => {
      const turutaPrepararAdjunto = vi.fn(() => seHaceCargo);
      const attachFile = vi.fn();
      const w = shallowMount({
        mixins: [fileUploadMixin],
        data() {
          return {
            globalConfig: mockGlobalConfig,
            currentChat: mockCurrentChat,
          };
        },
        methods: { attachFile, turutaPrepararAdjunto, $t: msg => msg },
        template: '<div />',
      });
      return { w, turutaPrepararAdjunto, attachFile };
    };

    it('si se puede preparar, no avisa del limite ni lo adjunta tal cual', () => {
      const video = { name: 'prueba.mp4', type: 'video/mp4', size: 60e6 };
      checkFileSizeLimit.mockReturnValue(false);
      useAlert.mockClear();
      [true, false].forEach(directo => {
        mockGlobalConfig.directUploadsEnabled = directo;
        const { w, turutaPrepararAdjunto, attachFile } = conPreparar(true);
        w.vm.onFileUpload(video);
        expect(turutaPrepararAdjunto).toHaveBeenCalledWith(video);
        expect(attachFile).not.toHaveBeenCalled();
      });
      expect(useAlert).not.toHaveBeenCalled();
    });

    it('si no (un PDF, o sin nuestra API), el aviso de siempre', () => {
      checkFileSizeLimit.mockReturnValue(false);
      useAlert.mockClear();
      mockGlobalConfig.directUploadsEnabled = false;
      const { w, turutaPrepararAdjunto } = conPreparar(false);
      w.vm.onFileUpload({ name: 'contrato.pdf', size: 60e6 });
      expect(turutaPrepararAdjunto).toHaveBeenCalled();
      expect(useAlert).toHaveBeenCalledWith(expect.any(String));
    });
  });
});
