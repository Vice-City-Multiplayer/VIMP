import { AppCopy } from '@pollium/readable-react/errors/copy';

export const appCopy: AppCopy = {
    offline: 'The launcher is not answering. Open VODKA-MP again.',
    unknown: (code) => `Something went wrong (${code}).`,
    codes: {
        'Auth::Unauthorized': 'Not allowed.',
        'Auth::InvalidToken': 'Not allowed.',
        'RateLimit::TooManyRequests': 'Too many requests, wait a moment.',
        'Request::InvalidId': 'That item does not exist.',
        'Request::InvalidPagination': 'That page does not exist.',
        'Request::FileMissing': 'The file is missing.',
        'Request::FileTooLarge': 'The file is too large.',
        'Request::ValidationFailed': 'Check the highlighted fields.',
        'Server::Internal': 'The launcher failed. Check its console.'
    }
};
