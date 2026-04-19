'use client';
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Mail, Loader2, Send } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { sendComposedEmail } from './actions';

const emailSchema = z.object({
  to: z.string().email('Debe ser un correo electrónico válido.'),
  subject: z.string().min(1, 'El asunto es requerido.'),
  body: z.string().min(1, 'El cuerpo del correo es requerido.'),
});

type EmailFormData = z.infer<typeof emailSchema>;

export default function CorreoAuxiliaPage() {
    const { toast } = useToast();
    const { register, handleSubmit, formState: { errors, isSubmitting }, reset } = useForm<EmailFormData>({
        resolver: zodResolver(emailSchema),
    });

    const onSubmit = async (data: EmailFormData) => {
        const result = await sendComposedEmail({
            to: data.to,
            subject: data.subject,
            body: data.body.replace(/\n/g, '<br>'), // Convert newlines to breaks for HTML email
        });

        if (result.success) {
            toast({ title: "Éxito", description: result.message });
            reset(); // Clear the form on success
        } else {
            toast({
                variant: 'destructive',
                title: "Error al Enviar",
                description: result.message,
            });
        }
    };

    return (
        <div className="h-full flex flex-col gap-6">
            <header>
                <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2"><Mail /> Correo Auxilia</h1>
                <p className="text-muted-foreground">
                    Envía correos desde la cuenta <span className="font-mono text-primary">agendamiento.auxilia@yotesalvo.cl</span>.
                </p>
            </header>

            <form onSubmit={handleSubmit(onSubmit)}>
                <Card>
                    <CardHeader>
                        <CardTitle>Redactar Correo</CardTitle>
                        <CardDescription>
                            La funcionalidad de lectura de bandeja de entrada está deshabilitada. Utiliza este formulario para enviar correos.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="to">Para</Label>
                            <Input id="to" type="email" {...register('to')} placeholder="destinatario@ejemplo.com" />
                            {errors.to && <p className="text-sm font-medium text-destructive">{errors.to.message}</p>}
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="subject">Asunto</Label>
                            <Input id="subject" {...register('subject')} />
                            {errors.subject && <p className="text-sm font-medium text-destructive">{errors.subject.message}</p>}
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="body">Mensaje</Label>
                            <Textarea id="body" {...register('body')} rows={10} placeholder="Escribe tu mensaje aquí..." />
                            {errors.body && <p className="text-sm font-medium text-destructive">{errors.body.message}</p>}
                        </div>
                    </CardContent>
                </Card>
                <div className="mt-6 flex justify-end">
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                        Enviar Correo
                    </Button>
                </div>
            </form>
        </div>
    );
}
