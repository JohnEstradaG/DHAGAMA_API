import { z } from 'zod';
import { LOGIN_EVENTS } from '../services/login-log.service';

const email = z.string().trim().toLowerCase().pipe(z.email('Correo no válido').max(255));

/** bcrypt solo procesa los primeros 72 bytes, por eso se limita ese tamaño. */
export const passwordSchema = z
    .string({ error: 'La contraseña es obligatoria' })
    .min(8, 'La contraseña debe tener al menos 8 caracteres')
    .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'La contraseña es demasiado larga')
    .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), 'La contraseña debe incluir letras y números');

/** Token del enlace del correo: 32 bytes en base64url. */
const accessToken = z.string({ error: 'El enlace no es válido' }).regex(/^[A-Za-z0-9_-]{43}$/, 'El enlace no es válido');

const personName = z.string().trim().min(1, 'El nombre es obligatorio').max(255);
const optionalName = z
    .string()
    .trim()
    .max(255)
    .nullish()
    .transform((value) => (value ? value : null));
const idParam = z.coerce.number().int().positive();

export const loginSchema = z.object({
    email,
    password: z.string().min(1).max(200),
});

export const changePasswordSchema = z.object({
    currentPassword: z.string({ error: 'La contraseña actual es obligatoria' }).min(1, 'La contraseña actual es obligatoria').max(200),
    newPassword: passwordSchema,
});

export const forgotPasswordSchema = z.object({ email });

export const accessTokenParamSchema = z.object({ token: accessToken });

export const setPasswordSchema = z.object({
    token: accessToken,
    password: passwordSchema,
});

export const createUserSchema = z.object({
    email,
    name: personName,
    firstName: optionalName,
    lastName: optionalName,
    idRole: z.number().int().positive(),
});

export const updateUserSchema = createUserSchema;

export const updateStatusSchema = z.object({
    idStatus: z.union([z.literal(1), z.literal(2)]),
});

export const listUsersSchema = z.object({
    page: z.coerce.number().int().min(0).default(0),
    size: z.coerce.number().int().min(1).max(100).default(10),
    search: z.string().trim().max(100).default(''),
    status: z.coerce.number().int().min(0).max(2).default(0),
});

export const idParamSchema = z.object({ id: idParam });

export const listLoginLogSchema = z.object({
    page: z.coerce.number().int().min(0).default(0),
    size: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(100).default(''),
    event: z.union([z.literal(''), z.enum(LOGIN_EVENTS)]).default(''),
});
